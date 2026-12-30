import Image from "next/image";
import type {ReactNode} from "react";
import Link from "@/app/[locale]/_components/link";
import NextLinks from "@/app/[locale]/(composited)/_components/next-links";
import StoreLinks from "@/app/[locale]/(composited)/_components/store-links";
import PlaceGuides from "@/app/[locale]/(composited)/locations/_components/place-guide-finder";
import WorldMapPicture from "@/app/[locale]/(composited)/locations/_components/world-map-picture";
import {getLocationCoordinate} from "@/data/location-coordinates";
import {placeGuides} from "@/data/location-hub";
import type {LocationPage} from "@/data/location-types";
import {locationPages} from "@/data/locations";
import {getSpeciesBySlug} from "@/data/species";
import {placeLabel} from "@/lib/animal-map";
import type {LocationGuideWords} from "@/lib/location-guide-words";
import {fillLocationsWords} from "@/lib/page-locations-words";
import type {ScopedTranslator} from "@/loaders/translation";

type LocationsHubSectionsProps = {
    /** The words of `locations`. */
    t: ScopedTranslator;
    words: LocationGuideWords;
    /** The guides shown with their photo first. */
    featured: LocationPage[];
    /** Every guide, with its search (locations-directory.tsx). */
    directory: ReactNode;
};

/** The hub under the search near you: a few guides with photos, all of them, the zoos and reserves, and the way to the world map. */
export default function LocationsHubSections({t, words, featured, directory}: LocationsHubSectionsProps) {
    return (
        <>
            <section>
                <h2 className="part-title">{t("heroTitle")}</h2>
                <p className="part-intro">{t("featuredDescription")}</p>
                <h3 className="label mt-5">{t("featuredTitle")}</h3>
                <ul className="tiles tiles-photo mt-2 lg:grid-cols-6 [&_h4]:mt-2 [&_p]:line-clamp-2">
                    {featured.map((page) => (
                        <li key={page.slug}>
                            <Link href={`/locations/${page.slug}`}>
                                <Image src={page.featuredImage.src} alt={page.featuredImage.alt} width={300} height={225} />
                                <h4>{placeLabel(page.name)}</h4>
                                <p>{page.animalsToSpot.slice(0, 3).flatMap((animal) => getSpeciesBySlug(animal.speciesSlug)?.name ?? []).join(" · ")}</p>
                                <p>{page.description}</p>
                            </Link>
                        </li>
                    ))}
                </ul>
                <p className="mt-6 max-w-[44rem] text-base leading-7 text-ink-300">{t("heroDescription")} {t("heroTrust")}</p>
            </section>

            {directory}

            <PlaceGuides guides={placeGuides()} t={t} count={(count) => fillLocationsWords(words.hubGuides, {count})} />

            <section id="explore-map" className="scroll-mt-24">
                <h2 className="part-title">{words.hubMapTitle}</h2>
                <p className="part-intro">{words.hubMapText}</p>
                <Link href="/animal-map" className="mt-5 block max-w-3xl">
                    <WorldMapPicture places={locationPages.flatMap((page) => getLocationCoordinate(page.slug) ?? [])} />
                    <span className="btn btn-second mt-3">{words.hubMapLink}</span>
                </Link>
            </section>

            <NextLinks
                title={t("relatedExplorationTitle")}
                intro={t("relatedExplorationDescription")}
                links={[
                    {href: "/animals", label: t("browseAnimals")},
                    {href: "/animal-wisdom", label: t("animalWisdom")},
                    {href: "/blog", label: t("animalStories")}
                ]}
            />

            <section>
                <h2 className="part-title">{t("hubCtaTitle")}</h2>
                <p className="part-intro">{t("hubCtaDescription")}</p>
                <StoreLinks className="!mt-5 !justify-start" />
            </section>
        </>
    );
}
