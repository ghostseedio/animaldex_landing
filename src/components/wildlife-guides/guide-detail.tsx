/* eslint-disable @next/next/no-img-element -- seller pictures come from the storage, ready-made */
import Link from "@/app/[locale]/_components/link";
import GuideBuyerSections from "@/components/wildlife-guides/guide-buyer-sections";
import GuideHeroVideo from "@/components/wildlife-guides/guide-hero-video";
import {GUIDE_BAND, GUIDE_NEON, GuideBandHeader, GuideGlyph, GuideMonthBars, GuidePhoto, RarityLabel} from "@/components/wildlife-guides/guide-ui";
import {
    guideAuthorName,
    guideGalleryMedia,
    guideHeroMedia,
    guideMediaSrc,
    guidePeakMonth,
    type GuideDetail as GuideDetailData
} from "@/lib/virtual-wildlife-guides";
import {fillPluralWords} from "@/lib/plural-words";
import {APP_GUIDES_WORDS_EN, fillGuideWords, guideRarityWord, type AppGuidesWords} from "@/lib/app-guides-words";

/**
 * The guide as its buyer's part gets it. That part runs in the browser, so all it gets is sent with the page a second
 * time: the animals with the one photo address it draws, and none of the place's photos, months and long text.
 */
function guideForBuyer(guide: GuideDetailData): GuideDetailData {
    return {
        ...guide,
        summary: "",
        overview: "",
        media: [],
        banner: undefined,
        uploads: undefined,
        promoVideo: undefined,
        stats: undefined,
        species: guide.species.map((animal) => animal.photo ? {...animal, photo: {imageUrl: guideMediaSrc(animal.photo, "thumb") ?? undefined}} : animal)
    };
}

/**
 * A guide's page body (iOS WildlifeGuideDetailView): the banner with the
 * title, the highlights, who wrote it, the animals and photos, best time,
 * about, then the viewer-dependent sections (notes, local contacts, buying or
 * the bought state). Used by the public guide page and by
 * /app/guides/bought/[id] for a guide the author has since paused.
 */
export default function GuideDetail({guide, locale, viewerLoaded = false, words: readersWords, guideSales = true, authorCaptures = null}: {
    guide: GuideDetailData;
    /** C34-PROFILE §9: `guide_sales`; off, no Buy (one line says buying opens soon). */
    guideSales?: boolean;
    /** The author's animals caught, for the trust row; null when unknown (the row then shows the name only). */
    authorCaptures?: number | null;
    locale: string;
    viewerLoaded?: boolean;
    /** The reader's words; English on the public pages, which don't pass them. */
    words?: AppGuidesWords;
}) {
    const words = readersWords ?? APP_GUIDES_WORDS_EN;
    const hero = guideHeroMedia(guide);
    const photos = guideGalleryMedia(guide);
    const strip = photos.slice(1);
    const animals = guide.species.filter((animal) => !animal.hidden);
    const username = guide.seller?.username?.replace(/^@/, "");
    const author = guide.seller ? (username ? `@${username}` : guideAuthorName(guide.seller)) : words.theAuthor;
    const months = guide.stats?.monthCounts;
    const hasMonths = Array.isArray(months) && months.length === 12 && months.some((count) => count > 0);
    const peak = guidePeakMonth(months, locale);
    const days = guide.stats?.visitDayCount ?? 0;
        const highlights = [
        {value: String(guide.speciesCount), label: words.highlightSpecies},
        guide.rareSpeciesCount > 0 ? {value: String(guide.rareSpeciesCount), label: words.highlightRare} : null,
        peak ? {value: peak, label: words.highlightBestMonth} : null,
        days > 0 ? {value: String(days), label: days === 1 ? words.highlightDayOne : words.highlightDayOther} : null
    ].filter((item): item is {value: string; label: string} => item !== null).slice(0, 4);
    const region = (() => {
        if (!guide.countryCode) return null;
        try {
            return new Intl.DisplayNames([locale || "en"], {type: "region"}).of(guide.countryCode.toUpperCase()) ?? null;
        } catch {
            return null;
        }
    })();
    const trustLine = [authorCaptures !== null && authorCaptures > 0 ? fillPluralWords(words.s34AuthorTrust, {n: authorCaptures}, locale) : null, region].filter(Boolean).join(" · ");

    return (
        // (Dark in both themes, as it is drawn: in the light one its title, price and buyer's terms were dark on black.)
        <article className="theme-dark mx-auto w-full max-w-3xl bg-[#121212] pb-28 text-white">
            {/* (The buyer's part has the English words itself: only another language's are sent along.) */}
            <GuideBuyerSections
                initial={guideForBuyer(guide)}
                locale={locale}
                viewerLoaded={viewerLoaded}
                words={readersWords}
                guideSales={guideSales}
                lead={
                    <>
                        {guide.promoVideo ? (
                            <>
                                <GuideHeroVideo video={guide.promoVideo} label={words.s34TapForSound} />
                                <div className="px-4 pb-1 pt-5">
                                    <h1 className="font-display text-3xl font-bold leading-tight text-white [overflow-wrap:anywhere]">{guide.title}</h1>
                                    <p className="mt-1 text-[15px] text-white/70">{guide.areaLabel}</p>
                                </div>
                            </>
                        ) : (
                                <header className="relative flex min-h-[340px] w-full flex-col justify-between overflow-hidden bg-[#1F1F1F] md:min-h-[420px]">
                                    {hero ? (
                                        <GuidePhoto media={hero} size="hero" alt={fillGuideWords(words.heroAlt, {place: guide.areaLabel})} className="absolute inset-0 h-full w-full" />
                                    ) : (
                                        <span className="absolute inset-0" style={{background: `linear-gradient(135deg, ${GUIDE_NEON}55, #12351C)`}} aria-hidden="true" />
                                    )}
                                    {/* (The words bring their own dark ground, as tall as they are: a photo can be white right under them.) */}
                                    <nav className="relative flex flex-wrap gap-2 bg-[linear-gradient(to_bottom,rgb(0_0_0/0.72),rgb(0_0_0/0.62)_calc(100%_-_2rem),transparent)] px-[18px] pb-11 pt-3 text-[0.8125rem] text-white" aria-label={words.breadcrumb}>
                                        <Link href="/wildlife-guides" className="-my-1.5 py-1.5 hover:text-white">{words.title}</Link>
                                        <span aria-hidden="true">/</span>
                                        <span>{guide.areaLabel}</span>
                                    </nav>
                                    <div className="relative bg-[linear-gradient(to_top,rgb(0_0_0/0.88),rgb(0_0_0/0.68)_calc(100%_-_4rem),transparent)] px-[18px] pb-5 pt-16">
                                        <p className="label-sm" style={{color: GUIDE_NEON}}>
                                            {photos.length > 1 ? fillGuideWords(words.virtualGuidePhotos, {count: photos.length}) : words.virtualGuide}
                                        </p>
                                        <h1 className="mt-2 font-display text-3xl font-bold leading-tight text-white [overflow-wrap:anywhere] md:text-[2.5rem]">
                                            {guide.title}
                                        </h1>
                                        <p className="mt-2 text-sm text-white/85">{guide.areaLabel}</p>
                                    </div>
                                </header>
                        )}
                        {/* What the guide is for (3.4): one short line under the header. */}
                        <p className="px-4 pt-4 text-[15px] leading-6 text-white/80" data-testid="guide-purpose">{words.purposeLine}</p>
                        {/* Three reasons, before any long text (§5). */}
                        <ul className="grid gap-3 px-4 pt-4" data-testid="guide-reasons">
                            {[
                                {glyph: "pin" as const, title: words.s34ReasonPrices},
                                {glyph: "people" as const, title: words.s34ReasonTips},
                                {glyph: "chat" as const, title: fillGuideWords(words.s34ReasonChat, {author})}
                            ].map((item) => (
                                <li key={item.glyph} className="flex items-center gap-3">
                                    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-white/[0.08] text-white/80"><GuideGlyph name={item.glyph} className="h-[18px] w-[18px]" /></span>
                                    <span className="text-[16px] font-medium text-white">{item.title}</span>
                                </li>
                            ))}
                        </ul>
                    </>
                }
                trust={guide.seller ? (
                    <div className="mx-4 mt-4 flex min-h-[60px] items-center gap-3 rounded-card bg-white/[0.06] px-4 py-2.5" data-testid="guide-author-trust">
                        <span className="h-10 w-10 shrink-0 overflow-hidden rounded-full bg-white/10">
                            {guide.seller.avatarUrl ? <img loading="lazy" src={guide.seller.avatarUrl} alt="" className="h-full w-full object-cover" /> : null}
                        </span>
                        <span className="min-w-0 flex-1">
                            {username ? (
                                <Link href={`/u/${encodeURIComponent(username)}`} className="block truncate text-[16px] font-semibold text-white hover:underline">{guide.seller.displayName || author}</Link>
                            ) : <span className="block truncate text-[16px] font-semibold text-white">{author}</span>}
                            {trustLine ? <span className="mt-0.5 block truncate text-[13px] text-white/55">{trustLine}</span> : null}
                        </span>
                    </div>
                ) : null}
                about={<div className="mt-4">
            {guide.overview ? (
                <>
                    <GuideBandHeader title={words.aboutPlace} />
                    {/* Cut to four lines, but whole in the page for search engines. A second press cuts it again. */}
                    <details className={`${GUIDE_BAND} group px-[18px] py-4`}>
                        <summary className="cursor-pointer list-none [&::-webkit-details-marker]:hidden">
                            <span className="line-clamp-4 whitespace-pre-line text-[15px] leading-7 text-white/90 group-open:line-clamp-none">{guide.overview}</span>
                            <span className="mt-2 inline-block text-[13px] font-semibold group-open:hidden" style={{color: GUIDE_NEON}}>{words.readMore}</span>
                        </summary>
                    </details>
                </>
            ) : null}
                </div>}
                middle={<div className="mt-4">
            <div className={`${GUIDE_BAND} grid px-2 py-3.5`} style={{gridTemplateColumns: `repeat(${highlights.length}, minmax(0, 1fr))`}}>
                {highlights.map((item, index) => (
                    <div key={item.label} className={`text-center ${index > 0 ? "border-l border-white/10" : ""}`}>
                        <p className="font-display text-xl font-bold text-white">{item.value}</p>
                        <p className="label-sm mt-0.5">{item.label}</p>
                    </div>
                ))}
            </div>

            {animals.length > 0 ? (
                <>
                    <GuideBandHeader title={fillGuideWords(words.animalsFindHeader, {count: animals.length})} />
                    <div className={`${GUIDE_BAND} flex gap-2.5 overflow-x-auto px-[18px] py-3.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden`}>
                        {animals.map((animal) => {
                            const card = (
                                <>
                                    <span className="block h-40 w-[132px] overflow-hidden bg-[#2A2A2A]">
                                        {animal.photo ? <GuidePhoto media={animal.photo} size="card" alt={animal.name} className="h-full w-full" /> : (
                                            <span className="grid h-full w-full place-items-center text-white/35"><GuideGlyph name="paw" className="h-6 w-6" /></span>
                                        )}
                                    </span>
                                    <span className="mt-1.5 line-clamp-2 block text-xs font-semibold text-white">{animal.name}</span>
                                    <RarityLabel rarity={animal.rarity} label={guideRarityWord(words, animal.rarity)} />
                                </>
                            );
                            return animal.landingPageSlug ? (
                                <Link key={animal.speciesProfileId} href={`/animals/${animal.landingPageSlug}`} className="w-[132px] shrink-0 hover:opacity-90">{card}</Link>
                            ) : (
                                <span key={animal.speciesProfileId} className="w-[132px] shrink-0">{card}</span>
                            );
                        })}
                    </div>
                </>
            ) : null}

            {strip.length > 0 ? (
                <>
                    <GuideBandHeader title={words.placePhotosHeader} />
                    <div role="region" tabIndex={0} aria-label={words.placePhotosHeader} className={`${GUIDE_BAND} flex snap-x gap-1.5 overflow-x-auto px-[18px] py-3.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden`}>
                        {strip.map((item, index) => {
                            const look = "block h-[150px] w-[220px] shrink-0 snap-start overflow-hidden bg-[#2A2A2A]";
                            const photo = <GuidePhoto media={item} size="card" alt={fillGuideWords(words.placePhotoAlt, {number: index + 2, total: photos.length, place: guide.areaLabel})} className="h-full w-full" />;
                            // (A photo that has no address of its own is a picture, not a link that leads nowhere.)
                            return item.imageUrl
                                ? <a key={index} href={item.imageUrl} target="_blank" rel="noopener noreferrer" className={look}>{photo}</a>
                                : <div key={index} className={look}>{photo}</div>;
                        })}
                    </div>
                </>
            ) : null}

            {guide.seasonLine ? (
                <>
                    <GuideBandHeader title={words.bestTime} />
                    <div className={`${GUIDE_BAND} px-[18px] py-4`}>
                        <p className="text-sm leading-6 text-white">{guide.seasonLine}</p>
                        {hasMonths ? <div className="mt-4"><GuideMonthBars counts={months ?? []} /></div> : null}
                    </div>
                </>
            ) : null}
                </div>}
            />
        </article>
    );
}
