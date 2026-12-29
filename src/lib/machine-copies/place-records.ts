/**
 * Which animals have open sighting records in a place, and which stand on its list because somebody added them by hand:
 * sightings of threatened animals are often kept secret (scripts/place-animals/README.md). A copy may call only the
 * first ones recorded, so it counts and names the two apart.
 */
import type {LocationPage} from "@/data/location-types";
import {getLocationPage} from "@/data/locations";
import {getPlaceAnimals, getPlacesForSpecies, type PlaceAnimal, type PlaceAnimals} from "@/data/place-animals";
import {isAddedByHand} from "@/lib/species-places-server";

/** The animals of a place, both halves in the order of its list: the most often recorded first. */
export function animalsOfPlace(placeSlug: string): {recorded: PlaceAnimals | null; addedByHand: PlaceAnimal[]} {
    const all = getPlaceAnimals(placeSlug);
    const addedByHand = (all?.animals ?? []).filter((animal) => isAddedByHand(animal.slug, placeSlug));
    if (!all || addedByHand.length === 0) return {recorded: all, addedByHand};

    const isRecorded = (animal: PlaceAnimal) => !isAddedByHand(animal.slug, placeSlug);
    const animals = all.animals.filter(isRecorded);
    const groups = all.groups.map(({group, animals: members}) => ({group, animals: members.filter(isRecorded)})).filter((entry) => entry.animals.length > 0);
    return {recorded: animals.length > 0 ? {total: animals.length, animals, groups} : null, addedByHand};
}

/** The places of an animal that have a guide, both halves with the place where it is most typical first. */
export function placesOfAnimal(animalSlug: string): {recorded: LocationPage[]; addedByHand: LocationPage[]} {
    const pages = getPlacesForSpecies(animalSlug).flatMap((slug) => getLocationPage(slug) ?? []);
    return {
        recorded: pages.filter((page) => !isAddedByHand(animalSlug, page.slug)),
        addedByHand: pages.filter((page) => isAddedByHand(animalSlug, page.slug))
    };
}
