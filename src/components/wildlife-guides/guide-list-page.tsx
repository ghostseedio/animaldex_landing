import Link from "@/app/[locale]/_components/link";
import {GuideListRows, type GuideListRow} from "@/components/wildlife-guides/guide-list-rows";
import {GUIDE_BAND, GuideBandHeader, GuideGlyph, GuideMessageBand} from "@/components/wildlife-guides/guide-ui";
import {packGuidePhotos} from "@/lib/guide-list-photos";
import {getAbsoluteUrl} from "@/lib/site";
import {formatGuidePrice, guideMediaSrc, guidePath, guideSpeciesLine, type GuideCard} from "@/lib/virtual-wildlife-guides";

/** A guide's words and cover photos, as `GuideCoverTiles` picks them: the author's banner, or up to four photos. */
function rowOf(guide: GuideCard, locale: string): GuideListRow {
    const {banner} = guide;
    const cover = banner?.imageUrl || banner?.captureId ? [banner] : (guide.coverMedia ?? []).filter((media) => media?.captureId).slice(0, 4);
    return {
        href: guidePath(guide),
        title: guide.title,
        place: guide.areaLabel,
        animals: guideSpeciesLine(guide.speciesCount, guide.rareSpeciesCount),
        price: formatGuidePrice(guide.amountMinor, guide.currencyCode, locale),
        photos: packGuidePhotos(cover.map((media) => guideMediaSrc(media, "thumb")).filter((src): src is string => Boolean(src)))
    };
}

/** The links to narrower lists: their look, said once. */
const linksLook = "flex flex-wrap gap-2 px-[18px] py-3.5 text-xs font-semibold text-white/80 [&_a]:rounded-full [&_a]:border [&_a]:border-white/15 [&_a]:px-3.5 [&_a]:py-1.5 [&_a:hover]:border-white/40 [&_a:hover]:text-white";

/**
 * The public list pages (/wildlife-guides and its location and category
 * pages): a short explanation, links to narrower lists, then guide rows as
 * flush bands. Empty until virtual guides go public, so the empty state is a
 * normal page, not an error.
 */
export function GuideListPage({
    locale,
    path,
    eyebrow,
    title,
    intro,
    purpose,
    back,
    links,
    linksTitle,
    guides,
    listTitle,
    emptyTitle,
    emptyDetail
}: {
    locale: string;
    /** This page's own path, without the language. */
    path: string;
    eyebrow: string;
    title: string;
    intro: string;
    /** What a guide is for (3.4), one line under the intro. */
    purpose?: string;
    back?: {href: string; label: string};
    links?: {href: string; label: string}[];
    linksTitle?: string;
    guides: GuideCard[];
    listTitle: string;
    emptyTitle: string;
    emptyDetail: string;
}) {
    const rows = guides.map((guide) => rowOf(guide, locale));
    return (
        <div className="mx-auto w-full max-w-3xl bg-[#121212] pb-16 pt-24 text-white light:bg-canvas-900 md:pt-28">
            <header className="px-[18px] pb-6">
                {back ? (
                    <Link href={back.href} className="text-sm font-semibold text-white/55 hover:text-white">‹ {back.label}</Link>
                ) : null}
                <p className="mt-4 text-[11px] font-extrabold uppercase tracking-[0.14em] text-primary-400">{eyebrow}</p>
                <h1 className="mt-2 font-display text-4xl font-bold leading-tight sm:text-5xl">{title}</h1>
                <p className="mt-4 text-base leading-7 text-white/65">{intro}</p>
                {purpose ? <p className="mt-3 text-base font-semibold leading-7 text-white/85" data-testid="guide-list-purpose">{purpose}</p> : null}
            </header>

            {links && links.length > 0 ? (
                <nav aria-label={linksTitle}>
                    <GuideBandHeader title={linksTitle ?? "Places"} />
                    <div className={`${GUIDE_BAND} ${linksLook}`}>
                        {links.map((link, index) => <Link key={index} href={link.href}>{link.label}</Link>)}
                    </div>
                </nav>
            ) : null}

            <GuideBandHeader title={guides.length > 0 ? `${listTitle} · ${guides.length}` : listTitle} />
            {rows.length > 0 ? (
                <GuideListRows
                    rows={rows}
                    noPhoto={rows.some((row) => row.photos.length === 0) ? (
                        <span className="col-span-2 row-span-2 grid place-items-center bg-[#2A2A2A] text-white/35"><GuideGlyph name="binoculars" className="h-6 w-6" /></span>
                    ) : undefined}
                    listUrl={getAbsoluteUrl(locale, path)}
                    site={getAbsoluteUrl(locale, "/").replace(/\/$/, "")}
                />
            ) : (
                <GuideMessageBand title={emptyTitle} detail={emptyDetail} icon="binoculars" />
            )}

            <GuideBandHeader title="What a virtual guide is" />
            <div className={`${GUIDE_BAND} px-[18px] py-4 text-sm leading-6 text-white/75`}>
                <p>
                    AnimalDex builds a guide for a place from one explorer&rsquo;s own wild sightings there: which animals they found, how rare they are, and when.
                    Buying a guide unlocks the author&rsquo;s notes for every animal, a direct chat with the author, and introductions to local people they met.
                </p>
                <p className="mt-3 text-xs leading-5 text-white/50">
                    It is advice from someone who has been there, not a tour: the author is not with you, and wildlife is never guaranteed.
                </p>
                <Link href="/earn-on-animaldex" className="mt-3 inline-block text-xs font-semibold text-primary-400 hover:underline">
                    How your sightings become a guide ›
                </Link>
            </div>
        </div>
    );
}
