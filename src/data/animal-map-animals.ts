/**
 * The animal that stands for each place on the world animal map (/animal-map): the lion on Kenya, the kiwi on New Zealand.
 *
 * animal-map-animals.json names them, chosen by hand (29 December 2026): an animal the place is known for, or one that lives
 * in few other places, always from the place's own list of animals (a zoo has no list, so there from its guide), and only
 * one whose drawing shows it well. An animal of the sea stands for places by the sea only. The best guess of a program was
 * a lion for India and a dugong for the desert of Egypt.
 *
 * One animal leaves most of Siberia empty. So the very big places have more of them (`more` in the file, 30 December 2026),
 * each in a part of the place where open records or a study show it: `near` says which, for whoever reads the file. They
 * stand for the parts that have no guide of their own, so they fill what is empty and take no room from any other place.
 *
 * To change one, write another animal of the same list into the file; animal-map-animals.test.ts says what is wrong with
 * it. A new place needs no entry: until somebody chooses, the first animal of its guide stands there.
 */
import mapAnimals from "@/data/animal-map-animals.json";
import type {LocationPage} from "@/data/location-types";
import {getPlaceAnimals} from "@/data/place-animals";

const chosen: Record<string, string> = mapAnimals.animals;
const more: Record<string, {animal: string; lat: number; lng: number; near: string}[]> = mapAnimals.more;

/** The slug of the animal drawn on the map for a place. Null when neither its list nor its guide names one. */
export function getMapAnimal(page: Pick<LocationPage, "slug" | "animalsToSpot">): string | null {
    const guide = page.animalsToSpot.map((spot) => spot.speciesSlug);
    const list = getPlaceAnimals(page.slug)?.animals.map((animal) => animal.slug) ?? [];
    const possible = new Set(list.length > 0 ? list : guide);
    // The lists are made anew from time to time: an animal that has left one no longer stands there.
    return [chosen[page.slug], ...guide, ...list].find((slug) => possible.has(slug)) ?? null;
}

/** The other animals of a very big place, and where in it each of them stands. None for nearly all places. */
export function getMoreMapAnimals(slug: string): {animal: string; lat: number; lng: number}[] {
    const list = new Set(getPlaceAnimals(slug)?.animals.map((animal) => animal.slug));
    return (more[slug] ?? []).filter(({animal}) => list.has(animal)).map(({animal, lat, lng}) => ({animal, lat, lng}));
}

/**
 * Places in the order in which their animals get room on the map, the best known first. On a map of the whole world sixty of
 * 640 animals can stand, so these decide what somebody sees first; after them come the countries, then the places with
 * the longest lists.
 */
export function inMapOrder<Place extends {slug: string; type: string; animals: number}>(places: readonly Place[]): Place[] {
    const rank = new Map(mapAnimals.bestKnown.map((slug, index) => [slug, index]));
    const rankOf = (place: Place) => rank.get(place.slug) ?? rank.size + Number(place.type !== "country");
    return [...places].sort((a, b) => rankOf(a) - rankOf(b) || b.animals - a.animals || a.slug.localeCompare(b.slug));
}
