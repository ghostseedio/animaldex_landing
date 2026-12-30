import Link from "@/app/[locale]/_components/link";
import NextLinks from "@/app/[locale]/(composited)/_components/next-links";
import {GuideListRows, type GuideListRow} from "@/components/wildlife-guides/guide-list-rows";
import {GuideGlyph} from "@/components/wildlife-guides/guide-ui";
import {packGuidePhotos} from "@/lib/guide-list-photos";
import {locationGuideWords} from "@/lib/location-guide-words";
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

type PageLinks = {title: string; links: {href: string; label: string}[]};

/**
 * The public list pages (/wildlife-guides and its location and category
 * pages): what a guide is, the narrower lists, then the guides themselves.
 * Empty until virtual guides go public, so the empty state is a normal page,
 * not an error.
 */
export function GuideListPage({
    locale,
    path,
    title,
    intro,
    purpose,
    back,
    places,
    more,
    guides,
    listTitle,
    emptyTitle,
    emptyDetail
}: {
    locale: string;
    /** This page's own path, without the language. */
    path: string;
    title: string;
    intro: string;
    /** What a guide is for (3.4), one line under the intro. */
    purpose?: string;
    back?: {href: string; label: string};
    /** The lists of single places, folded: there are forty of them. */
    places?: PageLinks;
    /** A few pages to go on with, under the guides. */
    more?: PageLinks;
    guides: GuideCard[];
    listTitle: string;
    emptyTitle: string;
    emptyDetail: string;
}) {
    const rows = guides.map((guide) => rowOf(guide, locale));
    return (
        <div className="page flex flex-col gap-10 md:gap-14">
            <div>
                <header className="page-head">
                    {back ? <nav className="text-sm text-ink-300"><Link href={back.href} className="inline-block py-1 hover:text-white">{back.label}</Link></nav> : null}
                    <h1>{title}</h1>
                    <p>{intro}</p>
                    {purpose ? <p className="!text-base font-semibold !text-white" data-testid="guide-list-purpose">{purpose}</p> : null}
                </header>
                <div className="mt-6 border-t border-white/10">
                    <details className="fold">
                        <summary><h2>What a virtual guide is</h2></summary>
                        <div>
                            <p>
                                AnimalDex builds a guide for a place from one explorer&rsquo;s own wild sightings there: which animals they found, how rare they are, and when.
                                Buying a guide unlocks the author&rsquo;s notes for every animal, a direct chat with the author, and introductions to local people they met.
                            </p>
                            <p className="mt-3">
                                It is advice from someone who has been there, not a tour: the author is not with you, and wildlife is never guaranteed.
                            </p>
                            <Link href="/earn-on-animaldex" className="link mt-2 inline-block py-1">How your sightings become a guide</Link>
                        </div>
                    </details>
                    {places?.links.length ? (
                        <details className="fold">
                            <summary><h2>{places.title} <span className="font-medium text-ink-300">{places.links.length}</span></h2></summary>
                            <ul className="flex !max-w-none flex-wrap gap-2 [&_a:hover]:bg-white/[0.14] [&_a]:inline-flex [&_a]:min-h-11 [&_a]:items-center [&_a]:rounded-tag [&_a]:bg-white/[0.08] [&_a]:px-3 [&_a]:text-[0.9375rem] [&_a]:font-semibold [&_a]:text-ink-100">
                                {places.links.map((link) => <li key={link.href}><Link href={link.href}>{link.label}</Link></li>)}
                            </ul>
                        </details>
                    ) : null}
                </div>
            </div>

            <section>
                <h2 className="part-title">{guides.length > 0 ? `${listTitle} · ${guides.length}` : listTitle}</h2>
                {rows.length > 0 ? (
                    <GuideListRows
                        rows={rows}
                        noPhoto={rows.some((row) => row.photos.length === 0) ? (
                            <span className="col-span-2 row-span-2 grid place-items-center text-ink-300"><GuideGlyph name="binoculars" className="h-6 w-6" /></span>
                        ) : undefined}
                        moreLabel={locationGuideWords(locale).hubMoreAnimals}
                        listUrl={getAbsoluteUrl(locale, path)}
                        site={getAbsoluteUrl(locale, "/").replace(/\/$/, "")}
                    />
                ) : (
                    <>
                        <p className="mt-4 text-[1.0625rem] font-semibold text-white">{emptyTitle}</p>
                        <p className="part-intro">{emptyDetail}</p>
                    </>
                )}
            </section>

            {more?.links.length ? <NextLinks title={more.title} links={more.links} /> : null}
        </div>
    );
}
