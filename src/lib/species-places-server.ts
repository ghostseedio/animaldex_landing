import {getLocationPage, locationPages} from "@/data/locations";
import {getPlacesForSpecies} from "@/data/place-animals";
import {pickSpeciesPlaces, type SpeciesPlace, type SpeciesPlaces} from "@/lib/species-places";
import addedByHand from "../../scripts/place-animals/also-here.json";

/** Guides named next to the recorded places. */
const GUIDES_SHOWN = 12;

/**
 * True when the animal stands on a place's list although no open record shows it there. Sightings of threatened animals
 * are often kept secret, so these are named by hand (scripts/place-animals/README.md). A page must not call them recorded.
 */
export function isAddedByHand(speciesSlug: string, placeSlug: string): boolean {
    return (addedByHand as Record<string, string[]>)[placeSlug]?.includes(speciesSlug) ?? false;
}

/**
 * The places an animal has been recorded in, ready for its page. Server only by weight: it reads every location page
 * and every place's animal list (over 1 MB), of which the page passes on one short line.
 */
export function getSpeciesPlaces(speciesSlug: string): SpeciesPlaces | null {
    return pickSpeciesPlaces(getPlacesForSpecies(speciesSlug), getLocationPage, (place) => isAddedByHand(speciesSlug, place));
}

let guidesBySpecies: Map<string, string[]> | null = null;

/**
 * Places whose guide shows this animal although nobody recorded it there in the wild: zoos and aquariums, and a few
 * places where it is too rare for the open records.
 */
export function getOtherPlaceGuides(speciesSlug: string): SpeciesPlace[] {
    if (!guidesBySpecies) {
        guidesBySpecies = new Map();
        for (const page of locationPages) {
            for (const {speciesSlug: slug} of page.animalsToSpot) {
                const guides = guidesBySpecies.get(slug);
                if (!guides) guidesBySpecies.set(slug, [page.slug]);
                else if (!guides.includes(page.slug)) guides.push(page.slug);
            }
        }
    }
    const recorded = new Set(getPlacesForSpecies(speciesSlug));
    const others = (guidesBySpecies.get(speciesSlug) ?? []).filter((slug) => !recorded.has(slug)).slice(0, GUIDES_SHOWN);
    return pickSpeciesPlaces(others, getLocationPage)?.groups.flatMap((group) => group.places) ?? [];
}
