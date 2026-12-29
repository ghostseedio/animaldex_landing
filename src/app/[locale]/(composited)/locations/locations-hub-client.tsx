"use client";

import Image from "next/image";
import Link from "@/app/[locale]/_components/link";
import StoreLinks from "@/app/[locale]/(composited)/_components/store-links";
import AnimalWorldMapLoader from "@/app/[locale]/(composited)/animal-map/_components/animal-world-map-loader";
import LocationsDirectory, {type DirectoryLabels, type DirectoryRegion} from "@/app/[locale]/(composited)/locations/_components/locations-directory";
import PlaceGuideFinder, {type PlaceGuideLabels, type PlaceGuideRow} from "@/app/[locale]/(composited)/locations/_components/place-guide-finder";
import type {LocationHubRegion} from "@/data/location-types";
import type {HubType} from "@/lib/location-directory";
import {fillLocationsWords} from "@/lib/page-locations-words";

/** A featured guide, shown as a card with its photo. */
export type FeaturedGuide = {
    slug: string;
    name: string;
    description: string;
    image: [src: string, alt: string];
    region: LocationHubRegion;
    types: HubType[];
    /** "Bali Myna · Water Monitor · Green Sea Turtle". */
    animals: string;
    zoos?: 1;
    reserves?: 1;
};

type LocationsHubClientProps = {
    locale: string;
    featured: FeaturedGuide[];
    placeGuides: PlaceGuideRow[];
    directory: DirectoryRegion[];
    /** "642 location guides", "2,364 animal profiles", "Real spotting ideas". */
    stats: string[];
    labels: {
        eyebrow: string;
        heroTitle: string;
        heroDescription: string;
        heroTrust: string;
        exploreMap: string;
        browseLocations: string;
        mapTitle: string;
        mapText: string;
        mapLink: string;
        featuredTitle: string;
        featuredDescription: string;
        animalsToSpot: string;
        openGuide: string;
        ctaTitle: string;
        ctaDescription: string;
        browseAnimals: string;
        relatedTitle: string;
        relatedDescription: string;
        animalWisdom: string;
        animalStories: string;
        animalEncyclopedia: string;
    };
    placeGuideLabels: Omit<PlaceGuideLabels, "regions" | "allRegions" | "openGuide">;
    directoryLabels: DirectoryLabels;
};

/** The three of them beside the headline. */
const FANNED = 3;

function FeaturedCard({guide, labels, directoryLabels, placeGuideLabels}: {guide: FeaturedGuide} & Pick<LocationsHubClientProps, "labels" | "directoryLabels" | "placeGuideLabels">) {
    const place = {location: guide.name};
    return (
        <article className="group flex h-full flex-col overflow-hidden bg-surface-900/65 shadow-[0_24px_70px_-48px_rgba(0,0,0,0.95)] transition duration-300 hover:-translate-y-1 hover:bg-surface-900">
            <div className="theme-dark relative block aspect-[16/10] overflow-hidden bg-surface-800">
                <Image src={guide.image[0]} alt={guide.image[1]} width={480} height={300} className="h-full w-full object-cover transition duration-500 group-hover:scale-[1.035]" />
                <div className="absolute inset-0 bg-gradient-to-t from-black/65 via-transparent to-transparent" />
                <span className="absolute bottom-4 left-4 rounded-full bg-black/60 px-3 py-1 text-xs font-semibold text-amber-100 backdrop-blur">{directoryLabels.regions[guide.region]}</span>
            </div>
            <div className="flex flex-1 flex-col p-5 md:p-6">
                <div className="flex flex-wrap gap-2 [&>span]:rounded-full [&>span]:bg-amber-200/[0.08] [&>span]:px-2.5 [&>span]:py-1 [&>span]:text-xs [&>span]:font-medium [&>span]:text-amber-100/85">
                    {guide.types.map((type) => <span key={type}>{directoryLabels.types[type]}</span>)}
                </div>
                <h3 className="mt-4 font-display text-2xl font-bold text-white">{guide.name}</h3>
                <p className="mt-2 line-clamp-2 text-sm leading-6 text-ink-200 md:text-base">{guide.description}</p>
                {guide.animals ? (
                    <div className="mt-5 border-t border-white/[0.07] pt-4">
                        <p className="text-xs font-semibold text-ink-300">{labels.animalsToSpot}</p>
                        <p className="mt-1 line-clamp-1 text-sm text-ink-100">{guide.animals}</p>
                    </div>
                ) : null}
                <Link href={`/locations/${guide.slug}`} className="mt-5 inline-flex min-h-11 items-center text-sm font-bold text-primary-200 hover:text-primary-100">
                    {labels.openGuide} <span aria-hidden="true" className="ml-1 transition-transform group-hover:translate-x-1">→</span>
                </Link>
                {guide.zoos || guide.reserves ? (
                    <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2 border-t border-white/[0.07] pt-3 text-xs font-semibold text-ink-200 [&>a:hover]:text-primary-100">
                        {guide.zoos ? <Link href={`/locations/${guide.slug}/zoos`}>{fillLocationsWords(placeGuideLabels.zoosIn, place)}</Link> : null}
                        {guide.reserves ? <Link href={`/locations/${guide.slug}/wildlife-reserves`}>{fillLocationsWords(placeGuideLabels.reservesIn, place)}</Link> : null}
                    </div>
                ) : null}
            </div>
        </article>
    );
}

/**
 * The hub under the search near you: world map, zoo and reserve finder, a few guides with photos, and the complete
 * directory. All of it is in the server's HTML; what comes with it as data is short rows, never whole guides, so that
 * 640 guides stay lighter than 200 once were.
 */
export default function LocationsHubClient({locale, featured, placeGuides, directory, stats, labels, placeGuideLabels, directoryLabels}: LocationsHubClientProps) {
    return (
        <div className="flex flex-col gap-20 md:gap-28">
            <section className="relative overflow-hidden bg-[radial-gradient(circle_at_10%_10%,rgba(46,255,74,0.13),transparent_34%),linear-gradient(135deg,rgba(20,34,24,0.98),rgba(8,14,10,0.98))] px-6 py-9 light:bg-surface-900 light:bg-none light:shadow-[0_24px_70px_rgba(12,26,17,0.08)] md:px-10 md:py-12 lg:px-14">
                <div className="absolute -right-24 -top-24 h-72 w-72 rounded-full bg-amber-300/[0.07] blur-3xl" />
                <div className="relative grid items-center gap-10 lg:grid-cols-[1.05fr_0.95fr] lg:gap-14">
                    <div className="flex min-w-0 flex-col items-start">
                        <p className="text-xs font-semibold uppercase tracking-[0.22em] text-primary-200">{labels.eyebrow}</p>
                        <h2 className="mt-4 max-w-3xl font-display text-5xl font-bold tracking-tight text-white md:text-6xl">{labels.heroTitle}</h2>
                        <p className="mt-5 max-w-2xl text-lg leading-8 text-ink-100 md:text-xl">{labels.heroDescription}</p>
                        <div className="mt-7 flex w-full flex-col gap-3 sm:w-auto sm:flex-row [&>a]:flex [&>a]:min-h-12 [&>a]:items-center [&>a]:justify-center [&>a]:rounded-full [&>a]:px-6 [&>a]:font-bold">
                            <a href="#explore-map" className="bg-primary-400 text-canvas-950 hover:bg-primary-300">{labels.exploreMap}</a>
                            <a href="#location-guides" className="border border-white/15 text-white hover:border-primary-300/60">{labels.browseLocations}</a>
                        </div>
                        <p className="mt-5 text-sm text-ink-300">{labels.heroTrust}</p>
                        <div className="mt-7 flex flex-wrap gap-2.5 [&>span]:rounded-full [&>span]:bg-white/[0.06] [&>span]:px-3.5 [&>span]:py-2 [&>span]:text-sm [&>span]:text-ink-100">
                            {stats.map((stat) => <span key={stat}>{stat}</span>)}
                        </div>
                    </div>
                    <div className="relative min-h-[21rem]">
                        {featured.slice(0, FANNED).map((guide, index) => (
                            <Link
                                key={guide.slug}
                                href={`/locations/${guide.slug}`}
                                className="absolute left-1/2 block w-[84%] overflow-hidden border border-white/10 bg-surface-900 shadow-2xl transition hover:z-20"
                                style={{top: `${index * 25}%`, transform: `translateX(-50%) rotate(${(index - 1) * 2.2}deg)`, zIndex: 10 - index}}
                            >
                                <div className="grid grid-cols-[7rem_1fr] items-center gap-4 p-3 sm:grid-cols-[9rem_1fr]">
                                    <Image src={guide.image[0]} alt={guide.image[1]} width={160} height={112} className="h-24 w-full object-cover sm:h-28" />
                                    <div className="min-w-0">
                                        <p className="text-xs font-semibold text-amber-100">{directoryLabels.regions[guide.region]}</p>
                                        <p className="mt-1 truncate font-display text-xl font-bold text-white">{guide.name}</p>
                                        <p className="mt-1 truncate text-sm text-ink-300">{guide.animals}</p>
                                    </div>
                                </div>
                            </Link>
                        ))}
                    </div>
                </div>
            </section>

            <section id="explore-map" className="scroll-mt-28">
                <div className="mb-7 max-w-2xl">
                    <h2 className="font-display text-4xl font-bold text-white md:text-5xl">{labels.mapTitle}</h2>
                    <p className="mt-3 text-lg text-ink-200">
                        {labels.mapText} <Link href="/animal-map" className="font-semibold text-primary-200 underline underline-offset-4 hover:text-primary-100">{labels.mapLink}</Link>
                    </p>
                </div>
                <AnimalWorldMapLoader locale={locale} compact />
            </section>

            <PlaceGuideFinder
                guides={placeGuides}
                labels={{...placeGuideLabels, regions: directoryLabels.regions, allRegions: directoryLabels.allRegions, openGuide: labels.openGuide}}
            />

            <section>
                <div className="mb-8 max-w-2xl">
                    <h2 className="font-display text-4xl font-bold text-white md:text-5xl">{labels.featuredTitle}</h2>
                    <p className="mt-3 text-lg text-ink-200">{labels.featuredDescription}</p>
                </div>
                <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
                    {featured.map((guide) => <FeaturedCard key={guide.slug} guide={guide} labels={labels} directoryLabels={directoryLabels} placeGuideLabels={placeGuideLabels} />)}
                </div>
            </section>

            <LocationsDirectory locale={locale} regions={directory} labels={directoryLabels} />

            <section className="overflow-hidden bg-[radial-gradient(circle_at_10%_20%,rgba(46,255,74,0.12),transparent_35%),linear-gradient(135deg,rgba(25,43,30,0.95),rgba(10,18,13,0.98))] px-6 py-10 text-center light:bg-surface-900 light:bg-none light:shadow-[0_24px_70px_rgba(12,26,17,0.08)] md:px-12 md:py-14">
                <h2 className="font-display text-4xl font-bold text-white md:text-5xl">{labels.ctaTitle}</h2>
                <p className="mx-auto mt-4 max-w-3xl text-lg leading-8 text-ink-100 md:text-xl">{labels.ctaDescription}</p>
                <StoreLinks className="mt-7" />
                <Link href="/animals" className="mt-5 inline-flex min-h-11 items-center text-primary-200 hover:text-primary-100">{labels.browseAnimals} →</Link>
            </section>

            <section className="border-t border-white/[0.08] pt-10">
                <h2 className="font-display text-3xl font-bold text-white">{labels.relatedTitle}</h2>
                <p className="mt-3 max-w-2xl text-ink-200">{labels.relatedDescription}</p>
                <div className="mt-6 flex flex-wrap gap-3 [&>a]:rounded-full [&>a]:bg-white/[0.06] [&>a]:px-4 [&>a]:py-2 [&>a]:text-primary-200 [&>a:hover]:bg-white/10">
                    <Link href="/animals">{labels.animalEncyclopedia}</Link>
                    <Link href="/animal-wisdom">{labels.animalWisdom}</Link>
                    <Link href="/blog">{labels.animalStories}</Link>
                </div>
            </section>
        </div>
    );
}
