/* eslint-disable @next/next/no-img-element -- species pictures come from the artwork store, ready-made */
import Link from "@/app/[locale]/_components/link";
import TierBadge from "@/app/[locale]/(composited)/rankings/_components/tier-badge";
import {getSpeciesArtworkRoute} from "@/data/species-artwork";
import {SHOWS_BATTLE_TIER} from "@/lib/battle-visibility";
import {originalAnimalSlug} from "@/lib/same-animal-pages";

export type PlaceSpecies = {
    slug: string;
    name: string;
    scientificName: string;
    tier: string;
    /** Resolved by the route so a species without its own icon can borrow a relative's. */
    artworkSrc?: string;
};

export default function AnimalsToSpot({species, title, description, captiveNote}: {
    species: PlaceSpecies[];
    title: string;
    description: string;
    /** Shown where the animals are held rather than wild. */
    captiveNote?: string;
}) {
    return (
        <section id="animals-to-spot" className="scroll-mt-24">
            <h2 className="part-title">{title}</h2>
            <p className="part-intro">{description}</p>
            {captiveNote ? <p className="part-intro">{captiveNote}</p> : null}
            <ul className="picks mt-5">
                {species.map((entry) => (
                    <li key={entry.slug}>
                        <Link href={`/animals/${originalAnimalSlug(entry.slug)}`}>
                            <img src={entry.artworkSrc ?? getSpeciesArtworkRoute(entry.slug)} alt="" width={64} height={64} loading="lazy" decoding="async" />
                            <div className="min-w-0">
                                <h3 className="flex flex-wrap items-center gap-x-2">{entry.name}{" "}{SHOWS_BATTLE_TIER ? <TierBadge tier={entry.tier} size="sm" /> : null}</h3>
                                <p className="italic">{entry.scientificName}</p>
                            </div>
                        </Link>
                    </li>
                ))}
            </ul>
        </section>
    );
}
