/**
 * Which AnimalDex animals have really been recorded in each place, and where each animal has been recorded.
 *
 * The lists come from open sighting records (GBIF), not from anybody's memory: place-animals.json holds, for every
 * location page, the species with records inside that place, most often recorded first. scripts/refreshPlaceAnimals.mjs
 * rebuilds it. Zoo animals, escaped pets, lost migrants and wrong identifications are taken out there, by checking each
 * record against the zones the species lives in and a list of hand corrections (scripts/place-animals/).
 *
 * Server only by weight (about 700 KB): pages pass the few names they need to the browser, never this file.
 */
import placeAnimalsJson from "@/data/place-animals.json";

export const ANIMAL_GROUPS = ["mammals", "birds", "reptiles", "amphibians", "fish", "insects", "sealife"] as const;
export type AnimalGroup = (typeof ANIMAL_GROUPS)[number];

export const ANIMAL_GROUP_LABELS: Record<AnimalGroup, {en: string; id: string}> = {
    mammals: {en: "Mammals", id: "Mamalia"},
    birds: {en: "Birds", id: "Burung"},
    reptiles: {en: "Reptiles", id: "Reptil"},
    amphibians: {en: "Amphibians", id: "Amfibi"},
    fish: {en: "Fish, sharks and rays", id: "Ikan, hiu, dan pari"},
    insects: {en: "Insects and spiders", id: "Serangga dan laba-laba"},
    sealife: {en: "Crabs, molluscs, corals and more", id: "Kepiting, moluska, karang, dan lainnya"}
};

export type PlaceAnimal = {slug: string; name: string; group: AnimalGroup};
export type PlaceAnimalGroup = {group: AnimalGroup; animals: PlaceAnimal[]};
export type PlaceAnimals = {total: number; animals: PlaceAnimal[]; groups: PlaceAnimalGroup[]};

type PlaceAnimalsFile = {
    generatedAt: string;
    source: string;
    species: [slug: string, name: string, group: AnimalGroup][];
    places: Record<string, number[]>;
};

const file = placeAnimalsJson as unknown as PlaceAnimalsFile;
const animals: PlaceAnimal[] = file.species.map(([slug, name, group]) => ({slug, name, group}));

export const placeAnimalsSource = {
    generatedAt: file.generatedAt,
    name: "GBIF, the Global Biodiversity Information Facility",
    url: "https://www.gbif.org",
    licence: "Sighting records shared under CC0 or CC BY 4.0"
};

/** Every place that has a list, by location slug. */
export const placesWithAnimals: readonly string[] = Object.keys(file.places);

/** The animals recorded in a place, most often recorded first, and the same animals by group. Null when there is no list. */
export function getPlaceAnimals(locationSlug: string): PlaceAnimals | null {
    const indexes = file.places[locationSlug];
    if (!indexes?.length) return null;
    const list = indexes.map((index) => animals[index]).filter(Boolean);
    return {
        total: list.length,
        animals: list,
        groups: ANIMAL_GROUPS.map((group) => ({group, animals: list.filter((animal) => animal.group === group)}))
            .filter((entry) => entry.animals.length > 0)
    };
}

/** How many of our animals have been recorded in a place, without building the list. */
export function countPlaceAnimals(locationSlug: string): number {
    return file.places[locationSlug]?.length ?? 0;
}

let placesBySpecies: Map<string, string[]> | null = null;

/**
 * The places an animal has been recorded in, as location slugs. The places where it is most typical come first: the
 * nearer the top of a place's own list it stands, the earlier that place comes.
 */
export function getPlacesForSpecies(speciesSlug: string): string[] {
    if (!placesBySpecies) {
        const ranked = new Map<string, {place: string; rank: number}[]>();
        for (const [place, indexes] of Object.entries(file.places)) {
            indexes.forEach((index, position) => {
                const slug = animals[index]?.slug;
                if (!slug) return;
                const entry = {place, rank: position / indexes.length};
                const list = ranked.get(slug);
                if (list) list.push(entry);
                else ranked.set(slug, [entry]);
            });
        }
        placesBySpecies = new Map(Array.from(ranked, ([slug, list]) =>
            [slug, list.sort((a, b) => a.rank - b.rank || a.place.localeCompare(b.place)).map((entry) => entry.place)]));
    }
    return placesBySpecies.get(speciesSlug) ?? [];
}
