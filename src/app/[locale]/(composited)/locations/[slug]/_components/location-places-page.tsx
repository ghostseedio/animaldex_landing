import Image from "next/image";
import Link from "@/app/[locale]/_components/link";
import StoreLinks from "@/app/[locale]/(composited)/_components/store-links";
import {LocationPage} from "@/data/locations";
import {getUniquePlaceSpeciesSlugs, WildlifePlace} from "@/data/location-places";
import {getAbsoluteUrl} from "@/lib/site";
import type {PageLocationsWords} from "@/lib/page-locations-words";
import AnimalsToSpot, {type PlaceSpecies} from "./animals-to-spot";
import {placeAnchor, type PlaceCardLabels} from "./place-card";
import PlacesList from "./places-search-filter";

export type LocationPlacesKind = "zoos" | "wildlife-reserves";

export type LocationPlacesLabels = PlaceCardLabels & {
    locations: string;
    pageCrumb: string;
    title: string;
    subtitle: string;
    heroCopy: string;
    placesCount: string;
    animalsCount: string;
    quickSummaryTitle: string;
    quickSummary: string;
    searchTitle: string;
    animalsTitle: string;
    animalsDescription: string;
    tipsTitle: string;
    tips: string[];
    backToLocation: string;
    browseLocations: string;
    browseAnimals: string;
    emptyTitle: string;
    emptyDescription: string;
    ctaTitle: string;
    ctaDescription: string;
    captiveNote: string;
};

export default function LocationPlacesPage({locale, location, places, kind, labels, species, words}: {
    locale: string;
    location: LocationPage;
    places: WildlifePlace[];
    kind: LocationPlacesKind;
    labels: LocationPlacesLabels;
    species: PlaceSpecies[];
    words: PageLocationsWords;
}) {
    const speciesSlugs = getUniquePlaceSpeciesSlugs(places);
    const pathname = `/locations/${location.slug}/${kind}`;
    const itemListSchema = places.length ? {
        "@context": "https://schema.org",
        "@type": "ItemList",
        name: labels.title,
        itemListElement: places.map((entry, index) => ({
            "@type": "ListItem",
            position: index + 1,
            name: entry.name,
            url: `${getAbsoluteUrl(locale, pathname)}#${placeAnchor(entry.name)}`
        }))
    } : null;
    const collectionSchema = {
        "@context": "https://schema.org",
        "@type": "CollectionPage",
        name: labels.title,
        description: labels.subtitle,
        url: getAbsoluteUrl(locale, pathname),
        inLanguage: locale,
        isPartOf: {"@type": "WebPage", url: getAbsoluteUrl(locale, `/locations/${location.slug}`), name: location.name}
    };
    const breadcrumbSchema = {
        "@context": "https://schema.org",
        "@type": "BreadcrumbList",
        itemListElement: [
            {"@type": "ListItem", position: 1, name: labels.locations, item: getAbsoluteUrl(locale, "/locations")},
            {"@type": "ListItem", position: 2, name: location.name, item: getAbsoluteUrl(locale, `/locations/${location.slug}`)},
            {"@type": "ListItem", position: 3, name: labels.pageCrumb, item: getAbsoluteUrl(locale, pathname)}
        ]
    };

    return (
        <div className="page flex flex-col gap-12 md:gap-16">
            <script type="application/ld+json" dangerouslySetInnerHTML={{__html: JSON.stringify([collectionSchema, breadcrumbSchema, ...(itemListSchema ? [itemListSchema] : [])])}} />

            <header className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,30rem)] lg:items-start lg:gap-x-12">
                <div className="page-head">
                    <nav aria-label={words.breadcrumbLabel} className="flex flex-wrap items-center gap-2 text-sm text-ink-300 [&_a:hover]:text-white [&_a]:inline-block [&_a]:py-1">
                        <Link href="/locations">{labels.locations}</Link><span aria-hidden="true">/</span>
                        <Link href={`/locations/${location.slug}`}>{location.name}</Link><span aria-hidden="true">/</span>
                        <span aria-current="page" className="text-white">{labels.pageCrumb}</span>
                    </nav>
                    <h1>{labels.title}</h1>
                    <p>{labels.subtitle}</p>
                    <div className="label mt-4">
                        {[location.name, places[0]?.country, `${places.length} ${labels.placesCount}`, `${speciesSlugs.length} ${labels.animalsCount}`].filter(Boolean).join(" · ")}
                    </div>
                </div>
                <Image
                    src={location.featuredImage.src}
                    alt={location.featuredImage.alt}
                    width={location.featuredImage.width}
                    height={location.featuredImage.height}
                    sizes="(min-width: 1024px) 30rem, 100vw"
                    priority
                    className="aspect-[4/3] w-full rounded-control bg-white/[0.06] object-cover"
                />
            </header>

            {places.length ? (
                <>
                    <section>
                        <h2 className="part-title">{labels.searchTitle}</h2>
                        <p className="part-intro">{labels.heroCopy}</p>
                        <PlacesList places={places} labels={labels} />
                    </section>

                    <AnimalsToSpot species={species} title={labels.animalsTitle} description={labels.animalsDescription} captiveNote={kind === "zoos" ? labels.captiveNote : undefined} />
                </>
            ) : (
                <section>
                    <h2 className="part-title">{labels.emptyTitle}</h2>
                    <p className="part-intro">{labels.emptyDescription}</p>
                </section>
            )}

            <section>
                <h2 className="part-title">{labels.tipsTitle}</h2>
                <ul className="mt-4 grid max-w-5xl list-disc gap-x-12 gap-y-2 pl-5 text-base leading-7 text-ink-200 md:grid-cols-2">
                    {labels.tips.map((tip) => <li key={tip}>{tip}</li>)}
                </ul>
            </section>

            <section>
                <h2 className="part-title">{labels.quickSummaryTitle}</h2>
                <p className="part-intro">{labels.quickSummary}</p>
                <ul className="rows mt-5 max-w-3xl [&_a]:text-[1.0625rem] [&_a]:font-semibold [&_a]:text-white">
                    <li><Link href={`/locations/${location.slug}`} className="row">{labels.backToLocation}</Link></li>
                    <li><Link href="/locations" className="row">{labels.browseLocations}</Link></li>
                    <li><Link href="/animals" className="row">{labels.browseAnimals}</Link></li>
                    <li><Link href="/blog" className="row">{words.animalStories}</Link></li>
                </ul>
            </section>

            <section>
                <h2 className="part-title">{labels.ctaTitle}</h2>
                <p className="part-intro">{labels.ctaDescription}</p>
                <StoreLinks className="!mt-5 !justify-start" />
            </section>
        </div>
    );
}
