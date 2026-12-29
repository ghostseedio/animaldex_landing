import type {Metadata} from "next";
import type {ReactNode} from "react";
import Link from "@/app/[locale]/_components/link";
import AboutStory, {type AboutStoryStep} from "@/app/[locale]/(composited)/about/_components/about-story";
import AboutArkClips from "@/app/[locale]/(composited)/about/_components/about-ark-clips";
import PlatformStoreBadges from "@/components/store/platform-store-badges";
import {Breadcrumbs, LinkRow, Paragraphs, TextSection} from "@/components/seo/text-page";
import {readAboutArkClips} from "@/data/about-ark-clips";
import {readPublicArk} from "@/data/ark-public";
import {readHomePhotoWall, type HomeWallPhoto} from "@/data/home-photo-wall";
import {ARK_HREF, WEB_APP_HREF} from "@/data/public-navigation";
import {localeConfig} from "@/i18n";
import {aboutClipTitle} from "@/lib/about-ark-clips";
import {formatAnimalCount} from "@/lib/animal-count";
import {arkMomentWords} from "@/lib/ark-moments";
import {HOME_WALL_SIZE} from "@/lib/home-photo-wall";
import {ABOUT_PATH, ANIMAL_SIMULATION_PATH, ARK_PAGES_UPDATED, arkPageImage} from "@/lib/seo/ark-pages";
import {buildPageMetadata} from "@/lib/seo/page-metadata";
import {getCatalogSpeciesPower} from "@/lib/species-power";
import {animalDexAppJsonLd, breadcrumbJsonLd, jsonLdHtml, organizationJsonLd, webPageJsonLd, type JsonLd} from "@/lib/seo/structured-data";
import {loadLocaleMessages} from "@/loaders/locale";
import {getPageWords, word} from "@/loaders/page-words";
import {getScopedTranslator} from "@/loaders/translation";

/**
 * /about (lane C34-ABOUT, owner 12-11: "the /about needs a massive improvement, needs to be way more visual and
 * storytelling"): the story of AnimalDex told mostly in pictures, then the facts, then the long words.
 *
 *   1. The story, one real animal as the reader scrolls (`AboutStory`, the home page's day-on-the-Ark mechanics): our
 *      founder's photo of a wild Komodo dragon (a frame of his own footage, Komodo Island, 14 October 2026), the card it
 *      became, its lesson, the Trial that takes a lesson into real life (a real app screen), and the Ark it lives on in.
 *   2. The Ark: live counts and real public Ark moment clips (`data/about-ark-clips.ts`).
 *   3. The people: today's photo wall (the home page's picks: grade 8+, wild, no people, no screen photos by the capture
 *      authenticity verdict, no possible minors), and real app screens of guides, Discover and a collection.
 *   4. One next step: the app (the visitor's own store) or the web app.
 *   5. AnimalDex in short: what it is, the company (GHOSTSEED LTD, No. 17287552), contact.
 *   6. More about AnimalDex: the long words (owner 11-27: text off the top of the main pages), unchanged; "Who makes
 *      AnimalDex" became the facts band.
 *
 * Honest by construction: every picture is real (the owner's footage, real public captures, real Ark renders and clips,
 * the 3.4 apps' own screens from the store run); nothing personal reaches the page beyond a shared photo's @username.
 */

export const revalidate = 3600;

export function generateStaticParams() {
    return localeConfig.locales.map((locale) => ({locale}));
}

type Props = {params: {locale: string}};

function pageLocale(locale: string) {
    return localeConfig.locales.includes(locale) ? locale : localeConfig.defaultLocale;
}

const SECTIONS = ["research", "pointOfView", "fieldGuides", "privacy"] as const;
const HOME_ART = "/images/home/ark";
// v2 folder: a fresh URL, because Cloudflare had cached a 404 for one image before the deploy (12-11).
const ART = "/images/about/v2";
/** The day of the founder's Komodo photo (the home hero's `CAPTURED_AT`). */
const PHOTOGRAPHED_AT = Date.UTC(2026, 9, 14);
const CONTACT_EMAIL = "support@animaldex.app";

export async function generateMetadata({params}: Props): Promise<Metadata> {
    const locale = pageLocale(params.locale);
    const [page, seo] = await Promise.all([getPageWords(locale, "pages.about"), getPageWords(locale, "seo")]);
    return buildPageMetadata({
        locale,
        path: ABOUT_PATH,
        title: word(page, "metaTitle"),
        description: word(page, "metaDescription"),
        image: arkPageImage(),
        imageAlt: word(seo, "arkImageAlt")
    });
}

function count(value: number, locale: string) {
    return value.toLocaleString(locale === "id" ? "id-ID" : "en-US");
}

const srcSet = (name: string, widths: number[], format: string, folder = HOME_ART) => widths.map((width) => `${folder}/${name}-${width}.${format} ${width}w`).join(", ");

/** A home-art picture in AVIF and WebP, filling its box. */
function Art({name, widths, alt, sizes, className, eager = false}: {name: string; widths: number[]; alt: string; sizes: string; className: string; eager?: boolean}) {
    return (
        <picture>
            <source type="image/avif" srcSet={srcSet(name, widths, "avif")} sizes={sizes} />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`${HOME_ART}/${name}-${widths[0]}.webp`} srcSet={srcSet(name, widths, "webp")} sizes={sizes} alt={alt} loading={eager ? "eager" : "lazy"} fetchPriority={eager ? "high" : undefined} decoding="async" draggable={false} className={className} />
        </picture>
    );
}

/** A real app screen (the 3.4 store run's raw frames), in a plain device outline. */
function Screen({name, alt, className = ""}: {name: string; alt: string; className?: string}) {
    return (
        // eslint-disable-next-line @next/next/no-img-element
        <img
            src={`${ART}/${name}-360.webp`}
            srcSet={`${ART}/${name}-360.webp 360w, ${ART}/${name}-720.webp 720w`}
            sizes="(min-width: 768px) 16rem, 60vw"
            width={360}
            height={782}
            alt={alt}
            loading="lazy"
            decoding="async"
            draggable={false}
            className={`h-auto select-none rounded-[1.75rem] border border-white/15 bg-black shadow-[0_24px_60px_rgba(0,0,0,0.45)] ${className}`}
        />
    );
}

/** A blurred, darkened copy of a picture behind a step's foreground. */
function Backdrop({name, widths}: {name: string; widths: number[]}) {
    return (
        <div aria-hidden="true" className="absolute inset-0 overflow-hidden">
            <Art name={name} widths={widths} alt="" sizes="50vw" className="h-full w-full scale-110 object-cover opacity-45 blur-2xl" />
        </div>
    );
}

/**
 * Where a step's foreground sits: above the words on a phone (they take the stage's foot; `--about-words` is their
 * height, smaller in the reduced-motion bands, which have no ruler), the right half on a desktop (the words sit bottom left).
 */
function Foreground({children}: {children: ReactNode}) {
    return <div className="absolute inset-x-4 bottom-[var(--about-words,23rem)] top-6 flex items-center justify-center md:inset-y-10 md:left-[48%] md:right-8">{children}</div>;
}

/** A band's head: the plate label over a hairline, the title, a line of intro (the home page's section head, re-set here). */
function BandHead({id, index, eyebrow, title, intro}: {id: string; index: string; eyebrow: string; title: string; intro?: string}) {
    return (
        <header className="mx-auto grid w-full max-w-[86rem] gap-y-4 px-4 md:grid-cols-12 md:gap-x-8 md:px-8">
            <p className="flex items-center gap-3 border-t border-line-200 pt-3 text-[11px] font-bold uppercase tracking-[0.18em] text-ink-300 md:col-span-12">
                <span className="text-primary-200 [font-variant-numeric:tabular-nums]">{index}</span>
                <span>{eyebrow}</span>
            </p>
            <h2 id={id} className="font-display text-[2.5rem] font-bold leading-[0.95] tracking-tight text-white [text-wrap:balance] md:col-span-7 md:text-6xl">{title}</h2>
            {intro ? <p className="max-w-xl self-end text-base leading-relaxed text-ink-200 md:col-span-5 md:text-lg">{intro}</p> : null}
        </header>
    );
}

function PhotoWall({photos, alt, by}: {photos: HomeWallPhoto[]; alt: (photo: HomeWallPhoto) => string; by: (photo: HomeWallPhoto) => string}) {
    return (
        <ul data-capture-media="" className="grid grid-cols-2 gap-px border-y border-line-200 bg-line-200 md:grid-cols-4 xl:grid-cols-6">
            {photos.map((photo, index) => (
                <li key={photo.captureId} className={`bg-canvas-950 ${index >= 8 ? "[@media(max-width:767px)]:hidden" : ""}`}>
                    <Link href={photo.href} className="theme-dark group relative block aspect-[4/3] overflow-hidden bg-surface-900 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary-300">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={photo.thumb} alt={alt(photo)} width={640} height={480} loading="lazy" decoding="async" draggable={false} className="h-full w-full select-none object-cover transition-transform duration-700 ease-out group-hover:scale-[1.04] motion-reduce:transition-none" />
                        <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-2/3 bg-gradient-to-t from-black/80 via-black/35 to-transparent" />
                        <span className="absolute inset-x-0 bottom-0 flex flex-col gap-0.5 px-2.5 pb-2 text-white sm:px-3 sm:pb-2.5">
                            <span className="truncate font-display text-[0.95rem] font-bold leading-tight sm:text-lg">{photo.animal}</span>
                            <span className="overflow-hidden text-[10.5px] font-semibold leading-tight text-white/80 [-webkit-box-orient:vertical] [-webkit-line-clamp:2] [display:-webkit-box] sm:text-xs">{photo.place} · {by(photo)}</span>
                        </span>
                    </Link>
                </li>
            ))}
        </ul>
    );
}

export default async function AboutPage({params}: Props) {
    const locale = pageLocale(params.locale);
    const [page, seo, landing, messages, snapshot, photos, clips] = await Promise.all([
        getPageWords(locale, "pages.about"),
        getPageWords(locale, "seo"),
        getScopedTranslator(locale, "landing"),
        loadLocaleMessages(locale),
        readPublicArk(revalidate),
        readHomePhotoWall().catch(() => null),
        readAboutArkClips()
    ]);
    const w = (key: string, values?: Record<string, string | number>) => word(page, key, values);
    const crumbs = [
        {name: word(seo, "breadcrumbHome"), href: "/"},
        {name: w("breadcrumb"), href: ABOUT_PATH}
    ];
    const jsonLd: JsonLd[] = [
        webPageJsonLd({
            locale,
            path: ABOUT_PATH,
            name: w("title"),
            description: w("metaDescription"),
            image: arkPageImage(),
            dateModified: ARK_PAGES_UPDATED,
            type: "AboutPage",
            mainEntity: {"@type": "Organization", "@id": `${organizationJsonLd()["@id"]}`, name: "AnimalDex"}
        }),
        organizationJsonLd(),
        animalDexAppJsonLd({description: w("metaDescription"), image: arkPageImage(), inLanguage: locale}),
        breadcrumbJsonLd(locale, crumbs.map((crumb) => ({name: crumb.name, path: crumb.href})))
    ];
    const paragraphs = (id: string) => ["p1", "p2"].map((key) => w(`${id}.${key}`, {catalog: formatAnimalCount(locale)}));
    const lesson = getCatalogSpeciesPower("komodo-dragon");
    const lessonName = lesson?.name?.trim() || "Apex Patience";
    const photographed = new Intl.DateTimeFormat(locale, {day: "numeric", month: "short", year: "numeric", timeZone: "UTC"}).format(new Date(PHOTOGRAPHED_AT));
    const counts = snapshot?.counts;
    const wall = photos && photos.wall.length >= HOME_WALL_SIZE ? photos.wall.slice(0, HOME_WALL_SIZE) : [];
    const momentWords = arkMomentWords(messages);
    const clipViews = clips
        .map((clip) => ({clip, title: aboutClipTitle(clip, momentWords)}))
        .filter((item): item is {clip: (typeof clips)[number]; title: string} => item.title !== null)
        .map(({clip, title}) => ({id: clip.id, title, videoUrl: clip.videoUrl, posterUrl: clip.posterUrl}));

    const steps: AboutStoryStep[] = [
        {
            key: "photo",
            heading: "h1",
            kicker: (
                <span className="inline-flex items-center gap-2">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src="/brand/logo/brandmark-transparent.svg" alt="" width={20} height={20} className="h-5 w-5" />
                    {w("photo.kicker")}
                </span>
            ),
            title: w("photo.title"),
            body: <p>{w("photo.body")}</p>,
            tick: w("photo.tick"),
            extra: (
                <p className="mt-1 inline-flex items-center gap-2 text-sm font-semibold text-white/65">
                    <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4 animate-bounce fill-none stroke-current stroke-2 motion-reduce:animate-none"><path d="M12 5v14M6 13l6 6 6-6" /></svg>
                    {w("scroll")}
                </p>
            ),
            media: (
                <picture>
                    <source media="(min-width: 768px)" type="image/avif" srcSet={srcSet("real-komodo-wide", [1024, 1480], "avif")} sizes="100vw" />
                    <source media="(min-width: 768px)" type="image/webp" srcSet={srcSet("real-komodo-wide", [1024, 1480], "webp")} sizes="100vw" />
                    <source type="image/avif" srcSet={srcSet("real-komodo-tall", [480, 680], "avif")} sizes="100vw" />
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={`${HOME_ART}/real-komodo-tall-480.webp`} srcSet={srcSet("real-komodo-tall", [480, 680], "webp")} sizes="100vw" alt={w("photo.alt")} fetchPriority="high" draggable={false} className="h-full w-full object-cover object-[50%_20%] md:object-[50%_30%]" />
                </picture>
            )
        },
        {
            key: "card",
            kicker: w("card.kicker"),
            title: w("card.title"),
            body: <p>{w("card.body")}</p>,
            tick: w("card.tick"),
            media: (
                <>
                    <Backdrop name="catch-komodo" widths={[480]} />
                    <Foreground>
                        <figure className="relative aspect-[3/4] h-full max-h-[36rem] overflow-hidden rounded-sm bg-[#13221a] shadow-[0_30px_80px_rgba(0,0,0,0.5)]">
                            <Art name="catch-komodo" widths={[480, 960]} alt={w("card.alt")} sizes="(min-width: 768px) 27rem, 70vw" className="h-full w-full object-cover" />
                            <figcaption className="absolute bottom-3 left-3 right-3 rounded-sm bg-[#f4f1e8] px-3 py-2.5 text-[#13221a] shadow-[0_10px_30px_rgba(0,0,0,0.28)]">
                                <span className="block truncate font-display text-lg font-bold leading-none">{w("card.name")}</span>
                                <span className="mt-1 block truncate text-[13px] italic leading-tight text-[#13221a]/75">Varanus komodoensis</span>
                                <span className="mt-2 block border-t border-[#13221a]/15 pt-1.5 text-[11px] font-semibold uppercase leading-snug tracking-[0.12em] text-[#13221a]/70">
                                    {w("card.label", {date: photographed})} · {w("card.place")}
                                </span>
                            </figcaption>
                        </figure>
                    </Foreground>
                </>
            )
        },
        {
            key: "lesson",
            kicker: w("lesson.kicker"),
            title: w("lesson.title"),
            body: <p>{w("lesson.body", {name: lessonName})}</p>,
            tick: w("lesson.tick"),
            media: (
                <>
                    <Backdrop name="catch-komodo" widths={[480]} />
                    <Foreground>
                        <blockquote className="flex max-w-xl flex-col gap-4 text-center md:text-left">
                            <p className="text-xs font-black uppercase tracking-[0.28em] text-primary-300">{lessonName}</p>
                            <p className="font-display text-[2rem] font-bold leading-[1.02] tracking-tight text-white [text-wrap:balance] md:text-6xl">“{w("lesson.quote")}”</p>
                        </blockquote>
                    </Foreground>
                </>
            )
        },
        {
            key: "trial",
            kicker: w("trial.kicker"),
            title: w("trial.title"),
            body: <p>{w("trial.body")}</p>,
            tick: w("trial.tick"),
            media: (
                <>
                    <div aria-hidden="true" className="absolute inset-0 bg-[radial-gradient(ellipse_60%_55%_at_70%_40%,rgba(33,192,94,0.16),transparent_70%)]" />
                    <Foreground>
                        <Screen name="app-trial" alt={w("trial.alt")} className="h-full w-auto max-h-[40rem]" />
                    </Foreground>
                </>
            )
        },
        {
            key: "aboard",
            kicker: w("aboard.kicker"),
            title: w("aboard.title"),
            body: <p>{w("aboard.body")}</p>,
            tick: w("aboard.tick"),
            media: (
                <>
                    <picture>
                        <source media="(min-width: 768px)" type="image/avif" srcSet={srcSet("poster-wide", [1280, 1920, 2400], "avif")} sizes="100vw" />
                        <source media="(min-width: 768px)" type="image/webp" srcSet={srcSet("poster-wide", [1280, 1920, 2400], "webp")} sizes="100vw" />
                        <source type="image/avif" srcSet={srcSet("poster-tall", [640, 828, 1080], "avif")} sizes="100vw" />
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={`${HOME_ART}/poster-tall-640.webp`} srcSet={srcSet("poster-tall", [640, 828, 1080], "webp")} sizes="100vw" alt={w("aboard.alt")} loading="lazy" decoding="async" draggable={false} className="h-full w-full object-cover" />
                    </picture>
                    <figure className="absolute right-4 top-6 w-36 md:right-[8%] md:top-[14%] md:w-72">
                        <div className="aspect-[3/4] overflow-hidden rounded-sm shadow-[0_24px_60px_rgba(0,0,0,0.5)] ring-1 ring-white/20">
                            <Art name="aboard-komodo" widths={[480, 720]} alt={w("aboard.insetAlt")} sizes="(min-width: 768px) 18rem, 9rem" className="h-full w-full object-cover" />
                        </div>
                        <figcaption className="mt-2 text-[11px] font-bold uppercase tracking-[0.14em] text-white/85 [text-shadow:0_1px_8px_rgba(0,0,0,0.6)]">{w("aboard.inset")}</figcaption>
                    </figure>
                </>
            )
        }
    ];

    const screens = [
        {key: "guides", name: "app-guide"},
        {key: "discover", name: "app-discover"},
        {key: "collection", name: "app-profile"}
    ];

    return (
        <div className="relative w-full bg-canvas-950">
            <script type="application/ld+json" dangerouslySetInnerHTML={{__html: jsonLdHtml(jsonLd)}} />
            {/* The story's first picture, fetched first (the page's largest paint). */}
            <link rel="preload" as="image" type="image/avif" media="(min-width: 768px)" imageSrcSet={srcSet("real-komodo-wide", [1024, 1480], "avif")} imageSizes="100vw" />
            <link rel="preload" as="image" type="image/avif" media="(max-width: 767px)" imageSrcSet={srcSet("real-komodo-tall", [480, 680], "avif")} imageSizes="100vw" />

            {/* 1. The story, in five pictures. */}
            <AboutStory steps={steps} label={w("heroLabel")} />

            {/* 2. The Ark: real counts, real moments. */}
            <section aria-labelledby="about-ark-title" className="theme-dark bg-[#06110b] pt-20 md:pt-28">
                <BandHead id="about-ark-title" index="01" eyebrow={w("arkBand.eyebrow")} title={w("arkBand.title")} intro={w("arkBand.intro")} />
                {counts && counts.animals ? (
                    <dl className="mt-10 grid grid-cols-3 gap-px border-y border-white/10 bg-white/10 md:mt-14">
                        {[
                            {value: counts.animals, label: w("arkBand.animals")},
                            {value: counts.species, label: w("arkBand.species")},
                            {value: counts.founders, label: w("arkBand.people")}
                        ].map((item) => (
                            <div key={item.label} className="flex flex-col-reverse gap-1 bg-[#06110b] px-4 py-5 md:px-8 md:py-8">
                                <dt className="text-[11px] font-semibold uppercase leading-tight tracking-[0.12em] text-white/60 md:text-xs">{item.label}</dt>
                                <dd className="font-display text-3xl font-bold leading-none tracking-tight text-white [font-variant-numeric:tabular-nums] md:text-6xl">{count(item.value, locale)}</dd>
                            </div>
                        ))}
                    </dl>
                ) : null}
                {clipViews.length >= 2 ? (
                    <div className={counts && counts.animals ? "" : "mt-10 md:mt-14"}>
                        <AboutArkClips clips={clipViews.slice(0, 4)} words={{play: w("arkBand.play"), pause: w("arkBand.pause")}} />
                    </div>
                ) : null}
                <div className="mx-auto flex w-full max-w-[86rem] px-4 py-8 md:px-8">
                    <Link href={ARK_HREF} className="inline-flex min-h-11 items-center gap-2 text-base font-bold text-white underline decoration-white/40 underline-offset-[6px] transition-colors hover:decoration-primary-400">
                        {w("arkBand.cta")} <span aria-hidden="true">→</span>
                    </Link>
                </div>
            </section>

            {/* 3. The people: today's photographs, and the places they share them. */}
            <section aria-labelledby="about-people-title" className="pt-20 md:pt-28">
                <BandHead id="about-people-title" index="02" eyebrow={w("people.eyebrow")} title={w("people.title")} intro={w("people.intro")} />
                {wall.length ? (
                    <div className="mt-10 md:mt-14">
                        <PhotoWall photos={wall} alt={(photo) => w("people.alt", {animal: photo.animal, place: photo.place, handle: photo.handle})} by={(photo) => w("people.by", {handle: photo.handle})} />
                    </div>
                ) : null}
                <ul className={`theme-dark flex snap-x snap-mandatory gap-px overflow-x-auto border-b border-white/10 bg-white/10 [scrollbar-width:none] md:grid md:grid-cols-3 md:overflow-visible ${wall.length ? "" : "mt-10 border-t md:mt-14"}`}>
                    {screens.map((screen) => (
                        <li key={screen.key} className="flex w-[78vw] max-w-[22rem] shrink-0 snap-start flex-col items-center gap-6 bg-[#06110b] px-6 pb-8 pt-10 md:w-auto md:max-w-none">
                            <Screen name={screen.name} alt={w(`people.${screen.key}.alt`)} className="w-full max-w-[15rem]" />
                            <div className="flex w-full max-w-[17rem] flex-col gap-1.5">
                                <h3 className="font-display text-2xl font-bold tracking-tight text-white">{w(`people.${screen.key}.title`)}</h3>
                                <p className="text-sm leading-relaxed text-white/75 md:text-base">{w(`people.${screen.key}.body`)}</p>
                            </div>
                        </li>
                    ))}
                </ul>
            </section>

            {/* 4. One next step. */}
            <section aria-labelledby="about-cta-title" className="theme-dark relative overflow-hidden border-b border-white/10 bg-[#06110b] px-4 py-20 md:py-28">
                <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-full bg-[radial-gradient(ellipse_50%_60%_at_50%_0%,rgba(33,192,94,0.14),transparent_70%)]" />
                <div className="relative mx-auto flex max-w-2xl flex-col items-center gap-6 text-center">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src="/brand/logo/brandmark-transparent.svg" alt="" width={72} height={72} loading="lazy" className="h-16 w-16 md:h-[4.5rem] md:w-[4.5rem]" />
                    <h2 id="about-cta-title" className="font-display text-[2.6rem] font-bold leading-[0.95] tracking-tight text-white [text-wrap:balance] md:text-7xl">{w("cta.title")}</h2>
                    <p className="text-lg text-white/80">{w("cta.body")}</p>
                    <div className="flex flex-col items-center gap-3">
                        <PlatformStoreBadges
                            locale={locale}
                            placement="page_about"
                            art={HOME_ART}
                            words={{appStore: landing("app.appStore"), googlePlay: landing("app.googlePlay"), alsoAppStore: landing("app.alsoAppStore"), alsoGooglePlay: landing("app.alsoGooglePlay")}}
                        />
                        <p className="flex items-center gap-2 text-sm text-white/60">
                            <span>{w("cta.or")}</span>
                            <Link href={WEB_APP_HREF} className="inline-flex min-h-11 items-center font-bold text-white underline decoration-white/40 underline-offset-[6px] transition-colors hover:decoration-primary-400">
                                {w("cta.web")}
                            </Link>
                        </p>
                    </div>
                </div>
            </section>

            {/* 5. AnimalDex in short: the facts that matter for trust. */}
            <section aria-labelledby="about-facts-title" className="pt-16 md:pt-20">
                <div className="mx-auto flex w-full max-w-[86rem] flex-col gap-5 px-4 md:px-8">
                    <Breadcrumbs items={crumbs} label={word(seo, "breadcrumbLabel")} />
                    <h2 id="about-facts-title" className="font-display text-3xl font-bold tracking-tight text-white md:text-4xl">{w("facts.title")}</h2>
                </div>
                <dl className="mt-8 grid gap-px border-y border-line-200 bg-line-200 md:grid-cols-3">
                    <div className="flex flex-col gap-2 bg-canvas-950 px-4 py-6 md:px-8 md:py-8">
                        <dt className="text-[11px] font-bold uppercase tracking-[0.18em] text-primary-200">{w("facts.whatLabel")}</dt>
                        <dd className="text-base leading-relaxed text-ink-200">{w("facts.what")}</dd>
                    </div>
                    <div className="flex flex-col gap-2 bg-canvas-950 px-4 py-6 md:px-8 md:py-8">
                        <dt className="text-[11px] font-bold uppercase tracking-[0.18em] text-primary-200">{w("facts.whoLabel")}</dt>
                        <dd className="text-base leading-relaxed text-ink-200">{w("facts.who")}</dd>
                    </div>
                    <div className="flex flex-col gap-2 bg-canvas-950 px-4 py-6 md:px-8 md:py-8">
                        <dt className="text-[11px] font-bold uppercase tracking-[0.18em] text-primary-200">{w("facts.contactLabel")}</dt>
                        <dd className="flex flex-col items-start gap-1 text-base leading-relaxed text-ink-200">
                            <a href={`mailto:${CONTACT_EMAIL}`} className="font-semibold text-white underline decoration-white/30 underline-offset-4 hover:decoration-primary-400">{CONTACT_EMAIL}</a>
                            <Link href="/contact" className="underline decoration-white/30 underline-offset-4 hover:text-white hover:decoration-primary-400">{w("facts.contactPage")}</Link>
                        </dd>
                    </div>
                </dl>
            </section>

            {/* 6. More about AnimalDex: the long words, kept low on the page. */}
            <section aria-labelledby="about-more-title" className="mx-auto flex w-full max-w-4xl flex-col gap-12 px-4 py-16 md:px-8 md:py-20">
                <h2 id="about-more-title" className="font-display text-3xl font-bold tracking-tight text-white md:text-4xl">{w("moreTitle")}</h2>
                {SECTIONS.map((id) => (
                    <TextSection key={id} id={id} title={w(`${id}.title`)}>
                        <Paragraphs items={paragraphs(id)} />
                    </TextSection>
                ))}
                <section aria-labelledby="about-links" className="flex flex-col gap-5 border-t border-line-300 pt-10">
                    <h2 id="about-links" className="font-display text-2xl font-extrabold tracking-tight text-white md:text-3xl">{w("linksTitle")}</h2>
                    <LinkRow
                        links={[
                            {href: ARK_HREF, label: w("linkArk"), primary: true},
                            {href: "/ark/how-it-works", label: w("linkHow")},
                            {href: "/ark/food-chain", label: w("linkFood")},
                            {href: ANIMAL_SIMULATION_PATH, label: w("linkSimulation")},
                            {href: "/talk", label: w("linkTalk")}
                        ]}
                    />
                </section>
            </section>
        </div>
    );
}
