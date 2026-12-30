import Link from "@/app/[locale]/_components/link";
import {WildlifePlace} from "@/data/location-places";
import {originalAnimalSlug} from "@/lib/same-animal-pages";

export type PlaceCardLabels = {
    typeLabels: Record<WildlifePlace["type"], string>;
    bestFor: string;
    animalsPreview: string;
    relatedSpecies: string;
};

/** Where on the page a place stands: the structured data points at it. */
export const placeAnchor = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, "-");

/** One place to visit: what it is, what it is good for, and its animals. */
export default function PlaceCard({place, labels}: {place: WildlifePlace; labels: PlaceCardLabels}) {
    return (
        <article id={placeAnchor(place.name)} className="scroll-mt-24 border-t border-white/10 pt-5">
            <h3 className="part-title-sm">{place.name}</h3>
            <p className="label mt-1.5">{labels.typeLabels[place.type]} · {place.locationName} · {place.region}</p>
            <p className="mt-3 text-base leading-7 text-ink-200">{place.shortDescription}</p>
            <dl className="mt-4 grid gap-3 text-[0.9375rem] leading-6 text-ink-100">
                <div>
                    <dt className="label-sm">{labels.bestFor}</dt>
                    <dd>{place.bestFor.join(" · ")}</dd>
                </div>
                <div>
                    <dt className="label-sm">{labels.animalsPreview}</dt>
                    <dd>{place.animalsToSpot.join(" · ")}</dd>
                </div>
                <div>
                    <dt className="label-sm">{labels.relatedSpecies}</dt>
                    <dd className="mt-2 flex flex-wrap gap-2">
                        {place.relatedSpeciesSlugs.map((speciesSlug) => (
                            <Link key={speciesSlug} href={`/animals/${originalAnimalSlug(speciesSlug)}`} className="chip chip-link">
                                {speciesSlug.split("-").map((part) => part.charAt(0).toUpperCase() + part.slice(1)).join(" ")}
                            </Link>
                        ))}
                    </dd>
                </div>
            </dl>
        </article>
    );
}
